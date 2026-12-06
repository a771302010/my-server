'use strict';

const path = require('path');
const { state, saveState } = require('../core/store');
const sessionService = require('../services/sessionService');

const MODULE_VERSION = '19.9.2';
const DEFAULT_MESSAGES_LIMIT = 50;
const MAX_MESSAGES_LIMIT = 200;
const CARD_NUMBER_REGEX = /^88\d{6}$/;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function loadGroupsService() {
  const candidates = [
    '../services/groupsService',
    '../../services/groupsService',
    path.join(__dirname, '..', 'services', 'groupsService.js'),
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
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_MESSAGES_LIMIT;
  return Math.min(MAX_MESSAGES_LIMIT, Math.max(1, Math.floor(num)));
}

function isMemberOfGroup(group, cardNumber) {
  const cleanCard = normalizeCard(cardNumber);
  if (!group || !cleanCard) return false;
  if (normalizeCard(group.ownerCard) === cleanCard) return true;
  const members = Array.isArray(group.members) ? group.members : [];
  return members.some((m) => {
    if (!m) return false;
    if (typeof m === 'string') return normalizeCard(m) === cleanCard;
    if (typeof m === 'object') {
      return normalizeCard(m.cardNumber || m.card || m.id) === cleanCard;
    }
    return false;
  });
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

async function handleGroupsApi({
  pathname,
  method,
  query,
  body,
  sendJson,
  safeSessionHelper: injectedHelper
}) {
  if (!pathname || !pathname.startsWith('/api/client/groups')) {
    return false;
  }

  try {
    if (pathname === '/api/client/groups' && method === 'GET') {
      const token = pickParam(query, 'token');
      const cardNumber = pickParam(query, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const memberCard = resolveActorCard(session, cardNumber);
      const listFn =
        typeof groupsService.listGroupsForMember === 'function'
          ? groupsService.listGroupsForMember.bind(groupsService)
          : () => Object.values((state && state.groups) || {});

      const groups = await listFn(state, memberCard);

      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        groups: Array.isArray(groups) ? groups : []
      });
    }

    if ((pathname === '/api/client/groups/get' || pathname === '/api/client/groups/detail') && method === 'GET') {
      const token = pickParam(query, 'token');
      const cardNumber = pickParam(query, 'cardNumber');
      const groupId = pickParam(query, 'groupId');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const group =
        typeof groupsService.findGroup === 'function'
          ? await groupsService.findGroup(state, groupId)
          : null;

      if (!group) {
        return sendJson(404, { ok: false, message: 'المجموعة غير موجودة.' });
      }

      const memberCard = resolveActorCard(session, cardNumber);
      if (!isMemberOfGroup(group, memberCard)) {
        return sendJson(403, { ok: false, message: 'أنت لست عضواً في هذه المجموعة.' });
      }

      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        group
      });
    }

    if (pathname === '/api/client/groups' && method === 'POST') {
      const token = pickParam(body, 'token');
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'غير مصرح بإنشاء مجموعة قبل التفعيل.' });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const ownerCard = resolveActorCard(session, cardNumber);
      if (!isValidSanadCard(ownerCard)) {
        return sendJson(400, {
          ok: false,
          message: 'رقم البطاقة يجب أن يكون من 8 أرقام ويبدأ بـ 88.'
        });
      }

      const result = await groupsService.createGroup(state, {
        name: body && body.name,
        description: body && body.description,
        ownerCard,
        ownerName: session.subscriberName || '',
        members: body && body.members
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر إنشاء المجموعة.' });
      }

      persistStateSafe();
      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        group: result.group
      });
    }

    if (pathname === '/api/client/groups/members' && method === 'POST') {
      const token = pickParam(body, 'token');
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'غير مصرح بإضافة أعضاء قبل التفعيل.' });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const actorCard = resolveActorCard(session, cardNumber);
      const groupId = String((body && body.groupId) || '').trim();
      const group =
        typeof groupsService.findGroup === 'function'
          ? await groupsService.findGroup(state, groupId)
          : null;

      if (!group) {
        return sendJson(404, { ok: false, message: 'المجموعة غير موجودة.' });
      }

      if (!isMemberOfGroup(group, actorCard)) {
        return sendJson(403, { ok: false, message: 'غير مصرح لك بتعديل أعضاء هذه المجموعة.' });
      }

      const normalizedMemberCard = normalizeCard(body && body.memberCard);
      if (!isValidSanadCard(normalizedMemberCard)) {
        return sendJson(400, {
          ok: false,
          message: 'رقم العضو المضاف يجب أن يكون من 8 أرقام ويبدأ بـ 88.'
        });
      }

      const result = await groupsService.addMemberToGroup(state, {
        groupId: group.id,
        memberCard: normalizedMemberCard,
        actorCard
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر إضافة العضو.' });
      }

      persistStateSafe();
      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        group: result.group
      });
    }

    if (pathname === '/api/client/groups/messages' && method === 'GET') {
      const token = pickParam(query, 'token');
      const cardNumber = pickParam(query, 'cardNumber');
      const groupId = pickParam(query, 'groupId');
      const limit = parseLimit(pickParam(query, 'limit'));
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, { ok: false, message: 'الحساب غير مفعّل بعد.' });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const group =
        typeof groupsService.findGroup === 'function'
          ? await groupsService.findGroup(state, groupId)
          : null;
      if (!group) {
        return sendJson(404, { ok: false, message: 'المجموعة غير موجودة.' });
      }

      const memberCard = resolveActorCard(session, cardNumber);
      if (!isMemberOfGroup(group, memberCard)) {
        return sendJson(403, { ok: false, message: 'أنت لست عضواً في هذه المجموعة.' });
      }

      const messages =
        typeof groupsService.getGroupMessages === 'function'
          ? await groupsService.getGroupMessages(state, group.id, limit)
          : [];

      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        groupId: group.id,
        messages: Array.isArray(messages) ? messages : []
      });
    }

    if (pathname === '/api/client/groups/messages' && method === 'POST') {
      const messagingAllowed =
        state && state.protocolConfig && state.protocolConfig.messagingEnabled !== undefined
          ? Boolean(state.protocolConfig.messagingEnabled)
          : true;

      if (!messagingAllowed) {
        return sendJson(403, {
          ok: false,
          code: 'MESSAGING_DISABLED_BY_ADMIN',
          message: 'خدمة المراسلة موقوفة حالياً بقرار من الإدارة.'
        });
      }

      const token = pickParam(body, 'token');
      const cardNumber = pickParam(body, 'cardNumber');
      const session = await resolveSession({ token, cardNumber, injectedHelper });

      if (!session || !session.activated) {
        return sendJson(401, {
          ok: false,
          message: 'غير مصرح بإرسال رسائل المجموعة قبل التفعيل.'
        });
      }

      if (hasCardMismatch(session, cardNumber)) {
        return sendJson(403, { ok: false, message: 'رقم البطاقة لا يطابق الجلسة النشطة.' });
      }

      const senderCard = resolveActorCard(session, cardNumber);
      const groupId = String((body && body.groupId) || '').trim();
      const group =
        typeof groupsService.findGroup === 'function'
          ? await groupsService.findGroup(state, groupId)
          : null;

      if (!group) {
        return sendJson(404, { ok: false, message: 'المجموعة غير موجودة.' });
      }

      if (!isMemberOfGroup(group, senderCard)) {
        return sendJson(403, { ok: false, message: 'أنت لست عضواً في هذه المجموعة.' });
      }

      const result = await groupsService.postGroupMessage(state, {
        groupId: group.id,
        senderCard,
        senderName: session.subscriberName || '',
        text: body && body.text,
        audioData: body && body.audioData,
        audioUrl: body && body.audioUrl,
        durationSec: body && body.durationSec,
        attachmentData: body && body.attachmentData,
        fileName: body && body.fileName,
        mimeType: body && body.mimeType
      });

      if (!result || !result.ok) {
        return sendJson(400, result || { ok: false, message: 'تعذر إرسال رسالة المجموعة.' });
      }

      persistStateSafe();
      return sendJson(200, {
        ok: true,
        version: MODULE_VERSION,
        messageItem: result.messageItem
      });
    }

    return sendJson(404, { ok: false, message: 'مسار المجموعات غير موجود.' });
  } catch (err) {
    console.error('[GROUPS-API] Error:', err && err.stack ? err.stack : err);
    return sendJson(500, { ok: false, message: 'حدث خطأ داخلي في خدمة المجموعات.' });
  }
}

module.exports = { handleGroupsApi };