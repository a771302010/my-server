'use strict';

const crypto = require('crypto');

const MAX_CALL_HISTORY = 300;
const STALE_ACTIVE_CALL_MS = 15 * 60 * 1000;
const ALLOWED_STATUSES = Object.freeze([
  'ringing',
  'ringing_confirmed',
  'active',
  'connected',
  'answered',
  'ended',
  'missed',
  'rejected',
  'busy',
  'failed'
]);
const ALLOWED_CALL_TYPES = Object.freeze(['voice', 'video', 'conference']);
const TERMINAL_STATUSES = new Set(['ended', 'missed', 'rejected', 'busy', 'failed']);
const ACTIVE_STATUSES = new Set(['active', 'connected', 'answered']);
const ROOM_OR_GROUP_REGEX = /^(grp-|chn-|ROOM-)[A-Za-z0-9_-]{1,28}$/;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
}

function normalizeCard(rawCard) {
  const digits = toAsciiDigits(rawCard).replace(/\D/g, '').trim();
  return digits.slice(0, 8);
}

function isValidSanadCard(cardNumber) {
  return /^88\d{6}$/.test(normalizeCard(cardNumber));
}

function isValidRoomOrGroup(target) {
  return ROOM_OR_GROUP_REGEX.test(String(target || '').trim());
}

function normalizeCallId(rawId) {
  return String(rawId || '').trim().toUpperCase().slice(0, 40);
}

function normalizeCallType(rawType) {
  const clean = String(rawType || 'voice').trim().toLowerCase();
  if (clean === 'audio') return 'voice';
  if (clean === 'group') return 'conference';
  return ALLOWED_CALL_TYPES.includes(clean) ? clean : 'voice';
}

function normalizeStatusValue(rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'accept' || s === 'accepted') return 'connected';
  if (s === 'hangup' || s === 'cancel' || s === 'cancelled') return 'ended';
  return s;
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.min(86400, Math.floor(Number(toAsciiDigits(seconds)) || 0)));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

function isCallStale(call, nowMs = Date.now()) {
  if (!call) return true;
  const updatedMs = Date.parse(call.updatedAt || call.startedAt || '');
  if (!Number.isFinite(updatedMs)) return false;
  return nowMs - updatedMs > STALE_ACTIVE_CALL_MS;
}

function findActiveCallBetween(stateObj, callerCard, calleeCard) {
  const calls = ensureCallsStore(stateObj);
  const caller = normalizeCard(callerCard);
  const callee = normalizeCard(calleeCard);
  if (!caller || !callee) return null;
  const nowMs = Date.now();

  return (
    calls.find((c) => {
      if (!c || TERMINAL_STATUSES.has(c.status) || isCallStale(c, nowMs)) return false;
      const a = normalizeCard(c.callerCard);
      const b = normalizeCard(c.calleeCard);
      return (a === caller && b === callee) || (a === callee && b === caller);
    }) || null
  );
}

function startVoiceCall(
  stateObj,
  {
    callerCard = '',
    callerName = '',
    calleeCard = '',
    calleeTarget = '',
    channel = 'web',
    callType = 'voice',
    roomCode = '',
    reuseActive = true
  } = {}
) {
  const cleanCaller = normalizeCard(callerCard);
  const cleanCallee = normalizeCard(calleeCard);
  const cleanTarget = String(calleeTarget || '').trim().slice(0, 120);

  if (!cleanCaller) {
    return { ok: false, code: 'CALLER_REQUIRED', message: 'رقم بطاقة المتصل مطلوب.' };
  }
  if (!isValidSanadCard(cleanCaller)) {
    return {
      ok: false,
      code: 'INVALID_CALLER_CARD',
      message: 'رقم بطاقة المتصل يجب أن يكون من 8 أرقام ويبدأ بـ 88.'
    };
  }

  const validCalleeCard = isValidSanadCard(cleanCallee) ? cleanCallee : '';
  const validRoomTarget = isValidRoomOrGroup(cleanTarget) ? cleanTarget : '';

  if (!validCalleeCard && !validRoomTarget && !cleanTarget) {
    return {
      ok: false,
      code: 'CALLEE_REQUIRED',
      message: 'رقم البطاقة المطلوب أو وجهة الاتصال مطلوبة.'
    };
  }
  if (cleanCallee && !validCalleeCard && !validRoomTarget && !cleanTarget) {
    return {
      ok: false,
      code: 'INVALID_CALLEE_CARD',
      message: 'رقم البطاقة المطلوب يجب أن يكون من 8 أرقام ويبدأ بـ 88.'
    };
  }
  if (validCalleeCard && validCalleeCard === cleanCaller) {
    return {
      ok: false,
      code: 'SELF_CALL_NOT_ALLOWED',
      message: 'لا يمكن إجراء مكالمة إلى نفس البطاقة.'
    };
  }

  const calls = ensureCallsStore(stateObj);

  if (reuseActive && validCalleeCard) {
    const existing = findActiveCallBetween(stateObj, cleanCaller, validCalleeCard);
    if (existing) {
      return { ok: true, call: existing, reused: true };
    }
  }

  const normalizedType = normalizeCallType(callType);
  const resolvedTarget =
    cleanTarget ||
    (validCalleeCard ? `بطاقة ${validCalleeCard}` : String(calleeCard || '').trim().slice(0, 120));

  const nowIso = new Date().toISOString();
  const callId = 'CALL-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const call = {
    id: callId,
    roomCode: String(roomCode || callId).trim().slice(0, 64),
    callType: normalizedType,
    callerCard: cleanCaller,
    callerName: String(callerName || '').trim().slice(0, 100) || `بطاقة ${cleanCaller}`,
    calleeCard: validCalleeCard,
    calleeTarget: resolvedTarget,
    channel: String(channel || 'web').trim().toLowerCase().slice(0, 32) || 'web',
    status: 'ringing',
    durationSec: 0,
    durationFormatted: '00:00',
    startedAt: nowIso,
    updatedAt: nowIso,
    answeredAt: null,
    endedAt: null
  };

  calls.unshift(call);
  if (calls.length > MAX_CALL_HISTORY) {
    calls.length = MAX_CALL_HISTORY;
  }

  return { ok: true, call, reused: false };
}

function updateVoiceCallStatus(stateObj, { callId = '', status = '', durationSec = 0, actorCard = '' } = {}) {
  const targetId = normalizeCallId(callId);
  const nextStatus = normalizeStatusValue(status);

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

  const cleanActor = normalizeCard(actorCard);
  if (
    cleanActor &&
    cleanActor !== normalizeCard(call.callerCard) &&
    cleanActor !== normalizeCard(call.calleeCard)
  ) {
    return { ok: false, code: 'FORBIDDEN_CALL_UPDATE', message: 'غير مصرح بتحديث حالة هذه المكالمة.' };
  }

  if (TERMINAL_STATUSES.has(call.status) && !TERMINAL_STATUSES.has(nextStatus)) {
    return { ok: true, call, ignoredTerminal: true };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  call.status = nextStatus;
  call.updatedAt = nowIso;

  if (ACTIVE_STATUSES.has(nextStatus) && !call.answeredAt) {
    call.answeredAt = nowIso;
  }

  if (TERMINAL_STATUSES.has(nextStatus)) {
    if (!call.endedAt) {
      call.endedAt = nowIso;
    }
    const rawDuration = Number(toAsciiDigits(durationSec));
    if (Number.isFinite(rawDuration) && rawDuration > 0) {
      call.durationSec = Math.max(0, Math.min(86400, Math.round(rawDuration)));
    } else if (call.answeredAt) {
      const answeredMs = Date.parse(call.answeredAt);
      const endedMs = Date.parse(call.endedAt);
      if (Number.isFinite(answeredMs) && Number.isFinite(endedMs)) {
        call.durationSec = Math.max(0, Math.min(86400, Math.round((endedMs - answeredMs) / 1000)));
      }
    }
    call.durationFormatted = formatDuration(call.durationSec);
  }

  return { ok: true, call };
}

function listVoiceCallsForCard(stateObj, cardNumber = '', limit = 50) {
  const calls = ensureCallsStore(stateObj);
  const cleanCard = normalizeCard(cardNumber);
  const safeLimit = Math.max(1, Math.min(200, Number(toAsciiDigits(limit || 50)) || 50));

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
  isValidSanadCard,
  isValidRoomOrGroup,
  formatDuration,
  ensureCallsStore,
  findVoiceCall,
  findActiveCallBetween,
  startVoiceCall,
  updateVoiceCallStatus,
  listVoiceCallsForCard
};
