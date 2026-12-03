'use strict';

const crypto = require('crypto');

const MAX_CALL_HISTORY = 300;
const ALLOWED_STATUSES = ['ringing', 'active', 'ended', 'missed', 'rejected'];
const ALLOWED_CALL_TYPES = ['voice', 'video'];

function normalizeCard(rawCard) {
  return String(rawCard || '').replace(/\D/g, '').trim();
}

function normalizeCallId(rawId) {
  return String(rawId || '').trim().toUpperCase();
}

function normalizeCallType(rawType) {
  const clean = String(rawType || 'voice').trim().toLowerCase();
  if (clean === 'audio') return 'voice';
  return ALLOWED_CALL_TYPES.includes(clean) ? clean : 'voice';
}

function ensureCallsStore(stateObj) {
  const target = stateObj && typeof stateObj === 'object' ? stateObj : {};
  if (!Array.isArray(target.voiceCalls)) {
    target.voiceCalls = [];
  }
  return target.voiceCalls;
}

function findVoiceCall(stateObj, callId) {
  const calls = ensureCallsStore(stateObj);
  const targetId = normalizeCallId(callId);
  if (!targetId) return null;
  return calls.find((c) => c && normalizeCallId(c.id) === targetId) || null;
}

function startVoiceCall(
  stateObj,
  {
    callerCard = '',
    callerName = '',
    calleeCard = '',
    calleeTarget = '',
    channel = 'web',
    callType = 'voice'
  } = {}
) {
  const cleanCaller = normalizeCard(callerCard);
  const cleanCallee = normalizeCard(calleeCard);
  const cleanTarget = String(calleeTarget || '').trim();

  if (!cleanCaller) {
    return { ok: false, code: 'CALLER_REQUIRED', message: 'رقم بطاقة المتصل مطلوب.' };
  }
  if (!cleanCallee && !cleanTarget) {
    return {
      ok: false,
      code: 'CALLEE_REQUIRED',
      message: 'رقم البطاقة المطلوب أو وجهة الاتصال مطلوبة.'
    };
  }

  const calls = ensureCallsStore(stateObj);
  const normalizedType = normalizeCallType(callType);
  const call = {
    id: 'CALL-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    callType: normalizedType,
    callerCard: cleanCaller,
    callerName: String(callerName || '').trim() || `بطاقة ${cleanCaller}`,
    calleeCard: cleanCallee,
    calleeTarget: cleanTarget || (cleanCallee ? `بطاقة ${cleanCallee}` : ''),
    channel: String(channel || 'web').trim().toLowerCase() || 'web',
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
  const targetId = normalizeCallId(callId);
  const nextStatus = String(status || '').trim().toLowerCase();

  if (!targetId) {
    return { ok: false, code: 'CALL_ID_REQUIRED', message: 'معرف المكالمة مطلوب.' };
  }
  if (!ALLOWED_STATUSES.includes(nextStatus)) {
    return { ok: false, code: 'INVALID_CALL_STATUS', message: 'حالة المكالمة غير صالحة.' };
  }

  const call = findVoiceCall(stateObj, targetId);
  if (!call) {
    return { ok: false, code: 'CALL_NOT_FOUND', message: 'المكالمة غير موجودة.' };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  call.status = nextStatus;

  if (nextStatus === 'active' && !call.answeredAt) {
    call.answeredAt = nowIso;
  }

  if (['ended', 'missed', 'rejected'].includes(nextStatus)) {
    call.endedAt = nowIso;
    const rawDuration = Number(durationSec);
    if (Number.isFinite(rawDuration) && rawDuration > 0) {
      call.durationSec = Math.max(0, Math.min(86400, Math.round(rawDuration)));
    } else if (call.answeredAt) {
      const answeredMs = Date.parse(call.answeredAt);
      if (Number.isFinite(answeredMs)) {
        call.durationSec = Math.max(0, Math.round((nowMs - answeredMs) / 1000));
      }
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
      return (
        normalizeCard(c.callerCard) === cleanCard || normalizeCard(c.calleeCard) === cleanCard
      );
    })
    .slice(0, safeLimit);
}

module.exports = {
  ALLOWED_STATUSES,
  ALLOWED_CALL_TYPES,
  ensureCallsStore,
  findVoiceCall,
  startVoiceCall,
  updateVoiceCallStatus,
  listVoiceCallsForCard
};
