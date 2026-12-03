'use strict';

const path = require('path');
const { state, saveState } = require('../core/store');
const sessionService = require('../services/sessionService');

function loadGroupsService() {
  const candidates = [
    '../services/groupsService',
    '../../services/groupsService',
    path.join(process.cwd(), 'services', 'groupsService.js')
  ];

  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded && typeof loaded.createGroup === 'function') {
        return loaded;
      }
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }
  }

  throw new Error('groupsService.js not found');
}

const groupsService = loadGroupsService();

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

async function handleGroupsApi({ pathname, method, query, body, sendJson }) {
  if (pathname === '/api/client/groups' && method === 'GET') {
    const token = pickParam(query, 'token');
    const cardNumber = pickParam(query, 'cardNumber');
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
    }

    const memberCard = cardNumber || session.cardNumber || '';
    return sendJson(200, {
      ok: true,
      groups: groupsService.listGroupsForMember(state, memberCard)
    });
  }

  if (pathname === '/api/client/groups' && method === 'POST') {
    const token = pickParam(body, 'token');
    const cardNumber = pickParam(body, 'cardNumber');
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'غير مصرح بإنشاء مجموعة قبل التفعيل.' });
    }

    const result = groupsService.createGroup(state, {
      name: body && body.name,
      description: body && body.description,
      ownerCard: cardNumber || session.cardNumber || '',
      ownerName: session.subscriberName || '',
      members: body && body.members
    });

    if (!result.ok) {
      return sendJson(400, result);
    }

    saveState();
    return sendJson(200, {
      ok: true,
      group: result.group
    });
  }

  if (pathname === '/api/client/groups/members' && method === 'POST') {
    const token = pickParam(body, 'token');
    const cardNumber = pickParam(body, 'cardNumber');
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'غير مصرح بإضافة أعضاء قبل التفعيل.' });
    }

    const result = groupsService.addMemberToGroup(state, {
      groupId: body && body.groupId,
      memberCard: body && body.memberCard
    });

    if (!result.ok) {
      return sendJson(400, result);
    }

    saveState();
    return sendJson(200, {
      ok: true,
      group: result.group
    });
  }

  if (pathname === '/api/client/groups/messages' && method === 'GET') {
    const token = pickParam(query, 'token');
    const cardNumber = pickParam(query, 'cardNumber');
    const groupId = pickParam(query, 'groupId');
    const limit = Number(pickParam(query, 'limit') || 50);
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
    }

    const group = groupsService.findGroup(state, groupId);
    if (!group) {
      return sendJson(404, { ok: false, message: 'المجموعة غير موجودة.' });
    }

    return sendJson(200, {
      ok: true,
      groupId: group.id,
      messages: groupsService.getGroupMessages(state, group.id, limit)
    });
  }

  if (pathname === '/api/client/groups/messages' && method === 'POST') {
    const token = pickParam(body, 'token');
    const cardNumber = pickParam(body, 'cardNumber');
    const session = await resolveSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'غير مصرح بإرسال رسائل المجموعة قبل التفعيل.' });
    }

    const result = groupsService.postGroupMessage(state, {
      groupId: body && body.groupId,
      senderCard: cardNumber || session.cardNumber || '',
      senderName: session.subscriberName || '',
      text: body && body.text,
      audioData: body && body.audioData,
      audioUrl: body && body.audioUrl,
      durationSec: body && body.durationSec
    });

    if (!result.ok) {
      return sendJson(400, result);
    }

    saveState();
    return sendJson(200, {
      ok: true,
      messageItem: result.messageItem
    });
  }

  return false;
}

module.exports = { handleGroupsApi };
