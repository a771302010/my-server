'use strict';

const path = require('path');
const { state, saveState } = require('../core/store');
const sessionService = require('../services/sessionService');

const DEFAULT_CALLS_LIMIT = 50;
const MAX_CALLS_LIMIT = 200;

function loadVoiceCallService() {
  const candidates = [
    '../services/voiceCallService',
    '../../services/voiceCallService',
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

  throw new Error('voiceCallService.js not found');
}

const voiceCallService = loadVoiceCallService();

function pickParam(source, key) {
  if (!source) return '';
  if (typeof source.get === 'function') {
    return String(source.get(key) || '').trim();
  }
  return String(source[key] || '').trim();
}

function normalizeCard(card) {
  return String(card || '').trim();
}

function parseLimit(rawLimit) {
  const num = Number(rawLimit);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_CALLS_LIMIT;
  return Math.min(MAX_CALLS_LIMIT, Math.max(1, Math.floor(num)));
}

function normalizeCallType(rawType) {
  const t = String(rawType || 'voice').trim().toLowerCase();
  return t === 'video' ? 'video' : 'voice';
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

  if (sessionService && typeof sessionService.findSession === 'function') {
    return sessionService.findSession(lookupObj);
  }

  return null;
}

async function handleVoiceCallsApi({
  pathname,
  method,
  query,
  body,
  sendJson,
  safeSessionHelper: injectedHelper
}) {
  if (!pathname || !pathname.startsWith('/api/client/calls')) {
    return false;
  }

  try {
    if (pathname === '/api/client/calls' && method === 'GET') {
      const token = pickParam(query, 'token');
      const cardNumber = pickParam(query, 'cardNumber');
      const limit = parseLimit(pickParam(query, 'limit'));
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
      }

      const targetCard = normalizeCard(cardNumber || session.cardNumber || '');
      const listFn =
        typeof voiceCallService.listVoiceCallsForCard === 'function'
          ? voiceCallService.listVoiceCallsForCard.bind(voiceCallService)
          : () => [];

      return sendJson(200, {
        ok: true,
        calls: listFn(state, targetCard, limit)
      });
    }

    if (pathname === '/api/client/calls/start' && method === 'POST') {
      const token = pickParam(body, 'token');
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, {
          ok: false,
          message: 'غير مصرح ببدء مكالمة قبل التفعيل.'
        });
      }

      const callType = normalizeCallType(body && (body.callType || body.mediaType || body.mode));
      const result = voiceCallService.startVoiceCall(state, {
        callerCard: normalizeCard(cardNumber || session.cardNumber || ''),
        callerName: session.subscriberName || '',
        calleeCard: body && body.calleeCard,
        calleeTarget: body && body.calleeTarget,
        channel: body && body.channel,
        callType
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر بدء المكالمة.' });
      }

      if (result.call && !result.call.callType) {
        result.call.callType = callType;
      }

      saveState();
      return sendJson(200, {
        ok: true,
        call: result.call
      });
    }

    if (pathname === '/api/client/calls/status' && method === 'POST') {
      const token = pickParam(body, 'token');
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, {
          ok: false,
          message: 'غير مصرح بتحديث حالة المكالمة قبل التفعيل.'
        });
      }

      if (typeof voiceCallService.updateVoiceCallStatus !== 'function') {
        return sendJson(501, { ok: false, message: 'خدمة تحديث حالة المكالمة غير متاحة.' });
      }

      const result = voiceCallService.updateVoiceCallStatus(state, {
        callId: body && body.callId,
        status: body && body.status,
        durationSec: body && body.durationSec,
        actorCard: normalizeCard(cardNumber || session.cardNumber || '')
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر تحديث حالة المكالمة.' });
      }

      saveState();
      return sendJson(200, {
        ok: true,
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
