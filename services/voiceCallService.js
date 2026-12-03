'use strict';

const crypto = require('crypto');

const MAX_CALL_HISTORY = 300;
const ALLOWED_STATUSES = ['ringing', 'active', 'ended', 'missed', 'rejected'];

function normalizeCard(rawCard) {
  return String(rawCard || '').replace(/\D/g, '').trim();
}

function normalizeCallId(rawId) {
  return String(rawId || '').trim().toUpperCase();
}

function ensureCallsStore(stateObj) {
  const target = stateObj && typeof stateObj === 'object' ? stateObj : {};
  if (!Array.isArray(target.voiceCalls)) {
    target.voiceCalls = [];
  }
  return target.voiceCalls;
}

function startVoiceCall(
  stateObj,
  { callerCard = '', callerName = '', calleeCard = '', calleeTarget = '', channel = 'web' } = {}
) {
  const cleanCaller = normalizeCard(callerCard);
  const cleanCallee = normalizeCard(calleeCard);
  const cleanTarget = String(calleeTarget || '').trim();

  if (!cleanCaller) {
    return { ok: false, code: 'CALLER_REQUIRED', message: 'رقم بطاقة المتصل مطلوب.' };
  }
  if (!cleanCallee && !cleanTarget) {
    return { ok: false, code: 'CALLEE_REQUIRED', message: 'رقم البطاقة المطلوب أو وجهة الاتصال مطلوبة.' };
  }

  const calls = ensureCallsStore(stateObj);
  const call = {
    id: 'CALL-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    callerCard: cleanCaller,
    callerName: String(callerName || '').trim() || `بطاقة ${cleanCaller}`,
    calleeCard: cleanCallee,
    calleeTarget: cleanTarget || (cleanCallee ? `بطاقة ${cleanCallee}` : ''),
    channel: String(channel || 'web').trim().toLowerCase(),
    status: 'ringing',
    durationSec: 0,
    startedAt: new Date().toISOString(),
    answeredAt: null,
    endedAt: null
  };

  calls.unshift(call);
  if (calls.length > MAX_CALL_HISTORY) {
    calls.length = MAX_CALL_HISTORY;
  }

  return { ok: true, call };
}

function updateVoiceCallStatus(stateObj, { callId = '', status = '', durationSec = 0 } = {}) {
  const calls = ensureCallsStore(stateObj);
  const targetId = normalizeCallId(callId);
  const nextStatus = String(status || '').trim().toLowerCase();

  if (!targetId) {
    return { ok: false, code: 'CALL_ID_REQUIRED', message: 'معرف المكالمة مطلوب.' };
  }
  if (!ALLOWED_STATUSES.includes(nextStatus)) {
    return { ok: false, code: 'INVALID_CALL_STATUS', message: 'حالة المكالمة غير صالحة.' };
  }

  const call = calls.find((c) => c && normalizeCallId(c.id) === targetId);
  if (!call) {
    return { ok: false, code: 'CALL_NOT_FOUND', message: 'المكالمة غير موجودة.' };
  }

  const nowIso = new Date().toISOString();
  call.status = nextStatus;

  if (nextStatus === 'active' && !call.answeredAt) {
    call.answeredAt = nowIso;
  }

  if (['ended', 'missed', 'rejected'].includes(nextStatus)) {
    call.endedAt = nowIso;
    const explicitDuration = Number(durationSec || 0);
    if (explicitDuration > 0) {
      call.durationSec = Math.max(0, Math.min(86400, Math.round(explicitDuration)));
    } else if (call.answeredAt) {
      const elapsed = Math.max(0, Math.round((Date.now() - Date.parse(call.answeredAt)) / 1000));
      call.durationSec = elapsed;
    }
  }

  return { ok: true, call };
}

function listVoiceCallsForCard(stateObj, cardNumber = '', limit = 50) {
  const calls = ensureCallsStore(stateObj);
  const cleanCard = normalizeCard(cardNumber);
  const safeLimit = Math.max(1, Math.min(200, Number(limit || 50) || 50));

  return calls
    .filter((c) => {
      if (!c || typeof c !== 'object') return false;
      if (!cleanCard) return true;
      return normalizeCard(c.callerCard) === cleanCard || normalizeCard(c.calleeCard) === cleanCard;
    })
    .slice(0, safeLimit);
}

module.exports = {
  ALLOWED_STATUSES,
  ensureCallsStore,
  startVoiceCall,
  updateVoiceCallStatus,
  listVoiceCallsForCard
};
