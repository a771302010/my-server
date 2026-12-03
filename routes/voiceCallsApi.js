'use strict';

const path = require('path');
const { state, saveState } = require('../core/store');
const sessionService = require('../services/sessionService');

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

async function resolveSession({ token, cardNumber }) {
  const cleanToken = String(token || '').trim();
  const cleanCard = String(cardNumber || '').trim();
  if (!cleanToken && !cleanCard) return null;

  if (sessionService && typeof sessionService.findSession === 'function') {
    return sessionService.findSession({ token: cleanToken, cardNumber: cleanCard });
  }
  return null;
}

async function handleVoiceCallsApi({ pathname, method, query, body, sendJson }) {
  if (pathname === '/api/client/calls' && method === 'GET') {
    const token = pickParam(query, 'token');
    const cardNumber = pickParam(query, 'cardNumber');
    const limit = Number(pickParam(query, 'limit') || 50);
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
    }

    const targetCard = cardNumber || session.cardNumber || '';
    return sendJson(200, {
      ok: true,
      calls: voiceCallService.listVoiceCallsForCard(state, targetCard, limit)
    });
  }

  if (pathname === '/api/client/calls/start' && method === 'POST') {
    const token = pickParam(body, 'token');
    const cardNumber = pickParam(body, 'cardNumber');
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'غير مصرح ببدء مكالمة صوتية قبل التفعيل.' });
    }

    const result = voiceCallService.startVoiceCall(state, {
      callerCard: cardNumber || session.cardNumber || '',
      callerName: session.subscriberName || '',
      calleeCard: body && body.calleeCard,
      calleeTarget: body && body.calleeTarget,
      channel: body && body.channel
    });

    if (!result.ok) {
      return sendJson(400, result);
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
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'غير مصرح بتحديث حالة المكالمة قبل التفعيل.' });
    }

    const result = voiceCallService.updateVoiceCallStatus(state, {
      callId: body && body.callId,
      status: body && body.status,
      durationSec: body && body.durationSec
    });

    if (!result.ok) {
      return sendJson(400, result);
    }

    saveState();
    return sendJson(200, {
      ok: true,
      call: result.call
    });
  }

  return false;
}

module.exports = { handleVoiceCallsApi };
