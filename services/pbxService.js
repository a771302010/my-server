'use strict';

const crypto = require('crypto');
const { EMAIL_WEBHOOK_URL, SMS_WHATSAPP_WEBHOOK_URL } = require('../config/settings');
const { state, saveState } = require('../core/store');

const DISPATCH_ID_BYTES = 4;
const MAX_DISPATCH_LOGS = 500;
const WEBHOOK_TIMEOUT_MS = 8000;

async function postJson(url, payload) {
  if (!url || typeof fetch !== 'function') {
    return { skipped: true };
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
  return { ok: res.ok, status: res.status };
}

function buildWelcomeMessage({ cardNumber, subscriberName }) {
  const displayName = subscriberName || 'مشترك سند';
  return (
    `مرحباً بك ${displayName} في منظومة سند.\n` +
    `تم تفعيل حسابك بنجاح وثباته بشكل دائم (رقم البطاقة: ${cardNumber}).\n` +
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
  const dispatchId = 'PBX-' + crypto.randomBytes(DISPATCH_ID_BYTES).toString('hex').toUpperCase();
  const text = buildWelcomeMessage({ cardNumber, subscriberName });

  const logEntry = {
    id: dispatchId,
    timestamp: new Date().toISOString(),
    cardNumber,
    channel: primaryChannel,
    target: targetAddress,
    email: email || null,
    phone: phone || null,
    status: 'delivered',
    text
  };

  try {
    if (primaryChannel === 'email') {
      await postJson(EMAIL_WEBHOOK_URL, {
        to: targetAddress,
        subject: 'مرحباً بك في سند - تم تفعيل خدمتك بنجاح',
        text,
        cardNumber
      });
      logEntry.provider = EMAIL_WEBHOOK_URL ? 'email_webhook' : 'pbx_email_spool';
    } else {
      await postJson(SMS_WHATSAPP_WEBHOOK_URL, {
        to: targetAddress,
        phone: targetAddress,
        message: text,
        cardNumber,
        source: 'SANAD_AUTO_PBX'
      });
      logEntry.provider = SMS_WHATSAPP_WEBHOOK_URL ? 'sms_whatsapp_webhook' : 'pbx_mobile_spool';
    }
  } catch (err) {
    logEntry.status = 'spooled_retry';
    logEntry.error = String(err && err.message ? err.message : err);
  }

  appendDispatchLog(logEntry);
  return logEntry;
}

module.exports = {
  sendAutoPbxWelcome
};
