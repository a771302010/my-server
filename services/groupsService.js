'use strict';

const crypto = require('crypto');

const MAX_GROUPS = 200;
const MAX_GROUP_MESSAGES = 300;
const MAX_AUDIO_DATA_CHARS = 2600000;
const MAX_ATTACHMENT_DATA_CHARS = 3600000;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeId(rawId) {
  return String(rawId || '').trim().toUpperCase().slice(0, 40);
}

function normalizeCard(rawCard) {
  return toAsciiDigits(rawCard).replace(/\D/g, '').trim().slice(0, 20);
}

function sanitizeFileName(rawName) {
  const clean = String(rawName || '').replace(/[^\w\u0600-\u06FF.\- ()]/g, '_').trim();
  return clean.slice(0, 120);
}

function sanitizeAudioData(rawAudio) {
  const str = String(rawAudio || '').trim();
  if (!str) return '';
  if (str.length > MAX_AUDIO_DATA_CHARS) return null;
  if (!/^data:audio\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(str)) {
    return '';
  }
  return str;
}

function sanitizeAttachmentData(rawData) {
  const str = String(rawData || '').trim();
  if (!str) return '';
  if (str.length > MAX_ATTACHMENT_DATA_CHARS) return null;
  if (!/^data:[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(str)) {
    return '';
  }
  return str;
}

function sanitizeAudioUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.length > 500) return '';
  if (/^https?:\/\/[^\s"'<>]+$/i.test(clean)) return clean;
  if ((clean.startsWith('/') || clean.startsWith('./')) && !clean.startsWith('//') && !clean.includes('..')) {
    return clean;
  }
  return '';
}

function ensureGroupsStore(stateObj) {
  const target = stateObj && typeof stateObj === 'object' ? stateObj : {};
  if (!Array.isArray(target.groups)) {
    target.groups = [];
  }
  return target.groups;
}

function isGroupMember(group, memberCard = '') {
  const cleanCard = normalizeCard(memberCard);
  if (!group || typeof group !== 'object' || !cleanCard) return false;
  if (normalizeCard(group.ownerCard) === cleanCard) return true;
  const members = Array.isArray(group.members) ? group.members : [];
  return members.map(normalizeCard).includes(cleanCard);
}

function createGroup(
  stateObj,
  { name, description = '', ownerCard = '', ownerName = '', members = [] } = {}
) {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return { ok: false, code: 'GROUP_NAME_REQUIRED', message: 'اسم المجموعة مطلوب.' };
  }

  const groups = ensureGroupsStore(stateObj);
  const cleanOwnerCard = normalizeCard(ownerCard);
  const memberSet = new Set(
    [cleanOwnerCard, ...(Array.isArray(members) ? members.map(normalizeCard) : [])].filter(Boolean)
  );

  const nowIso = new Date().toISOString();
  const group = {
    id: 'GRP-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    name: cleanName.slice(0, 100),
    description: String(description || '').trim().slice(0, 300),
    ownerCard: cleanOwnerCard,
    ownerName: String(ownerName || '').trim().slice(0, 100),
    members: Array.from(memberSet),
    messages: [],
    createdAt: nowIso,
    updatedAt: nowIso
  };

  groups.unshift(group);
  if (groups.length > MAX_GROUPS) {
    groups.length = MAX_GROUPS;
  }

  return { ok: true, group };
}

function listGroupsForMember(stateObj, memberCard = '') {
  const groups = ensureGroupsStore(stateObj);
  const cleanCard = normalizeCard(memberCard);

  return groups
    .filter((g) => {
      if (!g || typeof g !== 'object') return false;
      if (!cleanCard) return true;
      return isGroupMember(g, cleanCard);
    })
    .map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      ownerCard: g.ownerCard,
      ownerName: g.ownerName,
      membersCount: Array.isArray(g.members) ? g.members.length : 0,
      messagesCount: Array.isArray(g.messages) ? g.messages.length : 0,
      createdAt: g.createdAt,
      updatedAt: g.updatedAt
    }));
}

function findGroup(stateObj, groupId) {
  const groups = ensureGroupsStore(stateObj);
  const targetId = normalizeId(groupId);
  if (!targetId) return null;
  return groups.find((g) => g && normalizeId(g.id) === targetId) || null;
}

function addMemberToGroup(stateObj, { groupId, memberCard, actorCard = '' } = {}) {
  const group = findGroup(stateObj, groupId);
  if (!group) {
    return { ok: false, code: 'GROUP_NOT_FOUND', message: 'المجموعة غير موجودة.' };
  }

  const cleanActor = normalizeCard(actorCard);
  if (cleanActor && group.ownerCard && normalizeCard(group.ownerCard) !== cleanActor) {
    return { ok: false, code: 'FORBIDDEN_OWNER_ONLY', message: 'إضافة الأعضاء متاحة لمالك المجموعة فقط.' };
  }

  const cleanCard = normalizeCard(memberCard);
  if (!cleanCard) {
    return { ok: false, code: 'INVALID_MEMBER_CARD', message: 'رقم بطاقة العضو غير صحيح.' };
  }

  const currentMembers = Array.isArray(group.members)
    ? group.members.map(normalizeCard).filter(Boolean)
    : [];

  if (!currentMembers.includes(cleanCard)) {
    currentMembers.push(cleanCard);
    group.members = currentMembers;
    group.updatedAt = new Date().toISOString();
  } else {
    group.members = currentMembers;
  }

  return { ok: true, group };
}

function removeMemberFromGroup(stateObj, { groupId, memberCard, actorCard = '' } = {}) {
  const group = findGroup(stateObj, groupId);
  if (!group) {
    return { ok: false, code: 'GROUP_NOT_FOUND', message: 'المجموعة غير موجودة.' };
  }

  const cleanActor = normalizeCard(actorCard);
  if (cleanActor && group.ownerCard && normalizeCard(group.ownerCard) !== cleanActor) {
    return { ok: false, code: 'FORBIDDEN_OWNER_ONLY', message: 'إزالة الأعضاء متاحة لمالك المجموعة فقط.' };
  }

  const cleanCard = normalizeCard(memberCard);
  if (!cleanCard) {
    return { ok: false, code: 'INVALID_MEMBER_CARD', message: 'رقم بطاقة العضو غير صحيح.' };
  }

  if (normalizeCard(group.ownerCard) === cleanCard) {
    return { ok: false, code: 'CANNOT_REMOVE_OWNER', message: 'لا يمكن إزالة مالك المجموعة.' };
  }

  group.members = (Array.isArray(group.members) ? group.members : [])
    .map(normalizeCard)
    .filter((m) => m && m !== cleanCard);
  group.updatedAt = new Date().toISOString();

  return { ok: true, group };
}

function postGroupMessage(
  stateObj,
  {
    groupId,
    senderCard = '',
    senderName = '',
    text = '',
    audioData = '',
    audioUrl = '',
    durationSec = 0,
    attachmentData = '',
    fileName = '',
    mimeType = '',
    enforceMembership = true
  } = {}
) {
  const group = findGroup(stateObj, groupId);
  if (!group) {
    return { ok: false, code: 'GROUP_NOT_FOUND', message: 'المجموعة غير موجودة.' };
  }

  const cleanSenderCard = normalizeCard(senderCard);
  if (enforceMembership && Array.isArray(group.members) && group.members.length > 0) {
    if (!cleanSenderCard || !isGroupMember(group, cleanSenderCard)) {
      return { ok: false, code: 'NOT_GROUP_MEMBER', message: 'المرسل ليس عضواً في هذه المجموعة.' };
    }
  }

  const rawText = String(text || '').trim();
  const cleanAudio = sanitizeAudioData(audioData);
  if (cleanAudio === null) {
    return { ok: false, code: 'AUDIO_TOO_LARGE', message: 'حجم المقطع الصوتي أكبر من الحد المسموح.' };
  }

  const cleanAttachment = sanitizeAttachmentData(attachmentData);
  if (cleanAttachment === null) {
    return { ok: false, code: 'ATTACHMENT_TOO_LARGE', message: 'حجم المرفق أكبر من الحد المسموح.' };
  }

  const cleanFileName = sanitizeFileName(fileName);
  const cleanMimeType = String(mimeType || '').trim().slice(0, 100);
  const cleanUrl = sanitizeAudioUrl(audioUrl);

  const hasAudio = Boolean(cleanAudio || cleanUrl);
  const hasAttachment = Boolean(cleanAttachment || cleanFileName);
  const cleanText = rawText || (hasAttachment ? `📎 ${cleanFileName}` : '');

  if (!cleanText && !hasAudio && !hasAttachment) {
    return { ok: false, code: 'EMPTY_MESSAGE', message: 'نص الرسالة أو مرفق أو مقطع صوتي مطلوب.' };
  }

  const rawDuration = Number(toAsciiDigits(durationSec));
  const safeDuration = Number.isFinite(rawDuration)
    ? Math.max(0, Math.min(3600, rawDuration))
    : 0;

  const msg = {
    id: 'GMSG-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    groupId: group.id,
    senderCard: cleanSenderCard,
    sender: String(senderName || '').trim() || (cleanSenderCard ? `بطاقة ${cleanSenderCard}` : 'عضو'),
    type: hasAudio ? 'voice' : hasAttachment ? 'file' : 'text',
    text: cleanText.slice(0, 2000),
    audioData: cleanAudio || '',
    audioUrl: cleanUrl || '',
    attachmentData: cleanAttachment || '',
    fileName: cleanFileName || '',
    mimeType: cleanMimeType || '',
    durationSec: safeDuration,
    createdAt: new Date().toISOString()
  };

  group.messages = Array.isArray(group.messages) ? group.messages : [];
  group.messages.push(msg);
  if (group.messages.length > MAX_GROUP_MESSAGES) {
    group.messages = group.messages.slice(-MAX_GROUP_MESSAGES);
  }
  group.updatedAt = new Date().toISOString();

  return { ok: true, messageItem: msg, group };
}

function getGroupMessages(stateObj, groupId, limit = 50) {
  const group = findGroup(stateObj, groupId);
  if (!group) return [];
  const parsedLimit = Number(toAsciiDigits(limit || 50));
  const safeLimit = Math.max(1, Math.min(200, Number.isFinite(parsedLimit) ? parsedLimit : 50));
  const list = Array.isArray(group.messages) ? group.messages : [];
  return list.slice(-safeLimit);
}

module.exports = {
  ensureGroupsStore,
  isGroupMember,
  createGroup,
  listGroupsForMember,
  findGroup,
  addMemberToGroup,
  removeMemberFromGroup,
  postGroupMessage,
  getGroupMessages
};
