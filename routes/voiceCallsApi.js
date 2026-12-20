'use strict';

const path = require('path');
const { state, saveState } = require('../core/store');
const sessionService = require('../services/sessionService');

const MODULE_VERSION = '19.9.3';
const DEFAULT_CALLS_LIMIT = 50;
const MAX_CALLS_LIMIT = 200;
const CARD_NUMBER_REGEX = /^88\d{6}$/;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
}

function loadVoiceCallService() {
  const candidates = [
    '../services/voiceCallsService',
    '../services/voiceCallService',
    path.join(__dirname, '..', 'services', 'voiceCallsService.js'),
    path.join(__dirname, '..', 'services', 'voiceCallService.js'),
    '../../services/voiceCallsService',
    '../../services/voiceCallService',
    path.join(process.cwd(), 'services', 'voiceCallsService.js'),
    path.join(process.cwd(), 'services', 'voiceCallService.js')
  ];

  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded && typeof loaded.startVoiceCall === 'function') {
        return loaded;
      }
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }
  }

  throw new Error('voiceCallsService.js not found');
}

const voiceCallService = loadVoiceCallService();

function persistStateSafe() {
  if (typeof saveState !== 'function') return;
  try {
    saveState();
  } catch (_) {}
}

function pickParam(source, key) {
  if (!source) return '';
  if (typeof source.get === 'function') {
    return String(source.get(key) || '').trim();
  }
  return String(source[key] || '').trim();
}

function extractToken(source, headers) {
  const direct = pickParam(source, 'token');
  if (direct) return direct;
  const auth = headers && (headers.authorization || headers.Authorization);
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function normalizeCard(card) {
  return toAsciiDigits(card).replace(/\D/g, '').trim().slice(0, 8);
}

function isValidSanadCard(cardNumber) {
  return CARD_NUMBER_REGEX.test(normalizeCard(cardNumber));
}

function resolveActorCard(session, rawCard) {
  const sessionCard = normalizeCard(session && session.cardNumber);
  const requestedCard = normalizeCard(rawCard);
  if (sessionCard) return sessionCard;
  return requestedCard;
}

function hasCardMismatch(session, rawCard) {
  const sessionCard = normalizeCard(session && session.cardNumber);
  const requestedCard = normalizeCard(rawCard);
  return Boolean(sessionCard && requestedCard && sessionCard !== requestedCard);
}

function parseLimit(rawLimit) {
  const num = Number(toAsciiDigits(rawLimit));
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_CALLS_LIMIT;
  return Math.min(MAX_CALLS_LIMIT, Math.max(1, Math.floor(num)));
}

function parseDurationSec(rawDuration) {
  const num = Number(toAsciiDigits(rawDuration));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(86400, Math.round(num));
}

function normalizeCallType(rawType) {
  const t = String(rawType || 'voice').trim().toLowerCase();
  if (t === 'audio') return 'voice';
  if (t === 'video') return 'video';
  if (t === 'conference' || t === 'group') return 'conference';
  return 'voice';
}

async function resolveSession({ token, cardNumber, injectedHelper }) {
  const cleanToken = String(token || '').trim();
  const cleanCard = normalizeCard(cardNumber);
  if (!cleanToken && !cleanCard) return null;

  const lookupObj = { token: cleanToken, cardNumber: cleanCard };

  if (injectedHelper && typeof injectedHelper.resolveSession === 'function') {
    const fromService = await injectedHelper.resolveSession(sessionService, lookupObj);
    if (fromService) return fromService;

    if (cleanToken) {
      const byToken = await injectedHelper.resolveSession(sessionService, cleanToken);
      if (byToken) return byToken;
    }

    if (cleanCard) {
      const byCard = await injectedHelper.resolveSession(sessionService, cleanCard);
      if (byCard) return byCard;
    }

    if (state && state.sessions) {
      const fromState = await injectedHelper.resolveSession(state.sessions, lookupObj);
      if (fromState) return fromState;
    }
  }

  if (sessionService && typeof sessionService.resolveSession === 'function') {
    const resolved = await sessionService.resolveSession(lookupObj);
    if (resolved) return resolved;
  }

  if (sessionService && typeof sessionService.findSession === 'function') {
    return await sessionService.findSession(lookupObj);
  }

  return null;
}

async function handleVoiceCallsApi({
  pathname,
  method,
  query,
  body,
  headers,
  sendJson,
  safeSessionHelper: injectedHelper
}) {
  if (!pathname || !pathname.startsWith('/api/client/calls')) {
    return false;
  }

  try {
    if (pathname === '/api/client/calls' && method === 'GET') {
      const token = extractToken(query, headers);
      const cardNumber = pickParam(query, 'cardNumber');
      const limit = parseLimit(pickParam(query, 'limit'));
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const targetCard = resolveActorCard(session, cardNumber);
      const listFn =
        typeof voiceCallService.listVoiceCallsForCard === 'function'
          ? voiceCallService.listVoiceCallsForCard.bind(voiceCallService)
          : () => [];

      const calls = await listFn(state, targetCard, limit);

      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        calls: Array.isArray(calls) ? calls : []
      });
    }

    if (pathname === '/api/client/calls/start' && method === 'POST') {
      const callingAllowed =
        state && state.protocolConfig && state.protocolConfig.callingEnabled !== undefined
          ? Boolean(state.protocolConfig.callingEnabled)
          : true;

      if (!callingAllowed) {
        return sendJson(403, {
          ok: false,
          code: 'CALLING_DISABLED_BY_ADMIN',
          message: 'خدمة المكالمات موقوفة حالياً بقرار من الإدارة.'
        });
      }

      const token = extractToken(body, headers);
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, {
          ok: false,
          message: 'غير مصرح ببدء مكالمة قبل التفعيل.'
        });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const callerCard = resolveActorCard(session, cardNumber);
      if (!isValidSanadCard(callerCard)) {
        return sendJson(400, {
          ok: false,
          message: 'رقم بطاقة المتصل يجب أن يكون من 8 أرقام ويبدأ بـ 88.'
        });
      }

      const rawCalleeCard = normalizeCard(body && body.calleeCard);
      const calleeCard = isValidSanadCard(rawCalleeCard) ? rawCalleeCard : '';
      const calleeTarget = String((body && body.calleeTarget) || '').trim();
      const channel = String((body && body.channel) || '').trim();

      if (calleeCard && calleeCard === callerCard) {
        return sendJson(400, {
          ok: false,
          message: 'لا يمكن بدء مكالمة مع نفس بطاقة المتصل.'
        });
      }

      if (!calleeCard && !calleeTarget && !channel) {
        return sendJson(400, {
          ok: false,
          message: 'يجب تحديد رقم بطاقة المستلم أو هدف المكالمة.'
        });
      }

      const callType = normalizeCallType(body && (body.callType || body.mediaType || body.mode));

      const result = await voiceCallService.startVoiceCall(state, {
        callerCard,
        callerName: session.subscriberName || '',
        calleeCard,
        calleeTarget,
        channel,
        callType
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر بدء المكالمة.' });
      }

      if (result.call && !result.call.callType) {
        result.call.callType = callType;
      }

      persistStateSafe();
      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        call: result.call
      });
    }

    if (pathname === '/api/client/calls/status' && method === 'POST') {
      const token = extractToken(body, headers);
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, {
          ok: false,
          message: 'غير مصرح بتحديث حالة المكالمة قبل التفعيل.'
        });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const callId = String((body && body.callId) || '').trim();
      if (!callId) {
        return sendJson(400, { ok: false, message: 'معرّف المكالمة مطلوب.' });
      }

      if (typeof voiceCallService.updateVoiceCallStatus !== 'function') {
        return sendJson(501, { ok: false, message: 'خدمة تحديث حالة المكالمة غير متاحة.' });
      }

      const result = await voiceCallService.updateVoiceCallStatus(state, {
        callId,
        status: body && body.status,
        durationSec: parseDurationSec(body && body.durationSec),
        actorCard: resolveActorCard(session, cardNumber)
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر تحديث حالة المكالمة.' });
      }

      persistStateSafe();
      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        call: result.call
      });
    }

    return sendJson(404, { ok: false, message: 'مسار المكالمات غير موجود.' });
  } catch (err) {
    console.error('[VOICE-CALLS-API] Error:', err && err.stack ? err.stack : err);
    return sendJson(500, { ok: false, message: 'حدث خطأ داخلي في خدمة المكالمات.' });
  }
}

module.exports = { handleVoiceCallsApi };
