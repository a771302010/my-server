const crypto = require('crypto');
const { EMAIL_WEBHOOK_URL, SMS_WHATSAPP_WEBHOOK_URL } = require('../config/settings');
const { state, saveState } = require('../core/store');

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    if (!url) return resolve({ skipped: true });
    if (typeof fetch !== 'function') return resolve({ skipped: true });
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then((res) => resolve({ ok: res.ok, status: res.status }))
      .catch(reject);
  });
}

/**
 * السنترال التلقائي (SANAD-AUTO-PBX):
 * يرسل رسالة ترحيبية إلى الإيميل إن وُجد، وإلا يرسل إلى الجوال (واتساب / SMS / بوابة السنترال).
 */
async function sendAutoPbxWelcome({ cardNumber, subscriberName, email, phone, primaryChannel, targetAddress }) {
  const dispatchId = 'PBX-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const text =
    `مرحباً بك ${subscriberName || 'مشترك سند'} في منظومة سند.\n` +
    `تم تفعيل حسابك بنجاح وثباته بشكل دائم (رقم البطاقة: ${cardNumber}).\n` +
    `رسالة ترحيبية آلية من السنترال التلقائي (SANAD-AUTO-PBX).`;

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

  state.dispatchLogs.unshift(logEntry);
  if (state.dispatchLogs.length > 500) {
    state.dispatchLogs = state.dispatchLogs.slice(0, 500);
  }
  saveState();
  return logEntry;
}

module.exports = {
  sendAutoPbxWelcome
};
